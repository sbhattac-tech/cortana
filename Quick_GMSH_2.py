#!/usr/bin/python
# -*- coding: UTF-8 -*-


# SPLINES TO LINES: lines 126 - 143 have been added to this script in order to convert any splines to lines if some splines occur in GEO after conversion of BREP to GEO


    #### QUICK-GMSH ####

""" A GUI to automate the meshing of a urban scene with GMSH functions. 
→ Convert .brep into .geo; → Identify volume and surface entities;
→ Define mesh sizes; → Mesh and create the .med; → Import then export with Salome. """


# TODO: Ajouter un menu option (créer une barre des menus) avec les options suivantes :
#       - Changer l'emplacement du répertoire ou s'ouvre le bouton "Browse"
#       - Enregistrer les paramètres (mesh lenghts, roof detection, etc) actuel en tant que défaut
#       - Choisir l'emplacement de l'éditeur de texte et de Salome
#       - Choisir d'ouvrir le .geo juste créer avec un éditeur de texte
#       - Choisir d'ouvrir le .med juste créé avec Salome
# TODO: Pour les deux derniers points, on peux aussi le proposer en bouton à la fin de la simulation

#--------------------------SETTINGS

# folder where the file explorer will be open
initial_dir = "/home/sagnik/Simulations/IPR/0_geomed"
# version of Salome (look in : //opt/salome)
salome_folder = "appli_V7_6_0"

# default values :
ml_top_borders = 100    # mesh lenght top corner points
ml_low_borders = 70     # mesh lenght low corner points
ml_rest = 5             # mesh lenght rest of the scene points
roof_detec = 1          # roof surfaces detection (0 or 1)
salome_proces = 0       # import then export .med with Salome(0 or 1)...
                        # ...(will kill all Salome windows open)

#--------------------------/SETTINGS

def _sup_enhance_geo(path_geo):
    """ function to detect families and fill mesh lengh in a written geo """

    root = Tk()

    bord_top_var = StringVar()
    bord_low_var = StringVar()
    rest_var = StringVar()

    with open(path_geo, "r") as ofi:
        text_geo = ofi.readlines()
    # define dictionnaries of points, lines, surfaces and volumes 
    dic_point, dic_line, dic_surface, dic_volume = dictionaries_definition(text_geo)
    # detect all kind of surfaces and corners
    corners_top, corners_low, nocorner, VeinTop, VeinLat, VeinLow, Building, Roof, Ground, Air, TreeV, TreeS \
                = famille_definition(dic_point, dic_line, dic_surface, dic_volume)
    # modify .geo file with surfaces and mesh lenght and write it
    text_geo = modif_geo_entities(text_geo, VeinTop, VeinLat, VeinLow, Building, Roof, Ground, Air, TreeV, TreeS)
    text_geo = modif_geo_meshlenght(text_geo, corners_top, corners_low, nocorner, bord_top_var, bord_low_var, rest_var)
    with open(path_geo, "w") as ofi:
        ofi.write(''.join(text_geo))

    root.destroy()


def choose_file():
    """ open a file explorer to choose a file """

    path_file_sv.set(askopenfilename(title ="Choose a .brep or .geo file",
    initialdir =  initial_dir,
    filetypes =[('brep and geo files',('.brep','.geo')),('all files','.*')]))


def main():
    """ guidance depending on extension of choosen file and radio button """

    path_file = path_file_sv.get()
    extension = path_file[path_file.rfind("."):]

    if extension == ".brep":
        # from .brep file create .geo file
        path_geo = brep_to_geo(path_file)
        # read .geo file
        with open(path_geo, "r") as ofi:
            text_geo = ofi.readlines()
        # define dictionnaries of points, lines, surfaces and volumes 
        dic_point, dic_line, dic_surface, dic_volume = dictionaries_definition(text_geo)
        # detect all kind of surfaces and corners
        corners_top, corners_low, nocorner, VeinTop, VeinLat, VeinLow, Building, Roof, Ground, Air, TreeV, TreeS \
                    = famille_definition(dic_point, dic_line, dic_surface, dic_volume)
        # modify .geo file with surfaces and mesh lenght and write it
        text_geo = modif_geo_entities(text_geo, VeinTop, VeinLat, VeinLow, Building, Roof, Ground, Air, TreeV, TreeS)
        text_geo = modif_geo_meshlenght(text_geo, corners_top, corners_low, nocorner, bord_top_var, bord_low_var, rest_var)
        with open(path_geo, "w") as ofi:
            ofi.write(''.join(text_geo))
        # mesh the geometry 
        if geoormed.get() == "med":
            path_med = mesh_and_med(path_geo)
        else:
            showinfo("Done", "File .geo created!")
        # 
        if salome_proc.get():
            salome(path_med)
            showinfo("Done", "File .med created and usable!")
        else:
            showinfo("Done", "File .med created but it need to be import then export with Salome!")

    elif extension == ".geo":
        # mesh the geometry
        path_med = mesh_and_med(path_file)
        # 
        if salome_proc.get():
            salome(path_med)
            showinfo("Done", "File .med created and usable!")
        else:
            showinfo("Done", "File .med created but it need to be import then export with Salome!")


def brep_to_geo(path_brep):
    """ from a .brep file, create a .geo file with GMSH function """

    path_geo = path_brep[:path_brep.rfind(".")] + ".geo"
    command_geo = Popen("gmsh " +path_brep +" -o "+path_geo +" -0"\
                        , stdout=PIPE, shell =True)
    display_shell(command_geo)

    with open(path_geo, 'r') as ofi:
        content = ofi.read()
    newp = 0    
    spline = 0
    num_of_splines = 0
    while newp > -1 and spline > -1:
        newp = content.find(' = newp;\n')
        spline = content.find('\nSpline(')
        if newp > -1 and spline > -1:
            start = content.rfind(';\n', 0 , newp)
            end = content.find('};\n', spline)
            c_first = content.find(',', spline)
            c_last = content.rfind(', ', 0 , end)
            content = content[: start + 2] + 'L' + content[spline + 4 : c_first] + content[c_last :]
            num_of_splines = num_of_splines + 1
    with open(path_geo, 'w') as ofi:
        ofi.write(content)
    print 'Number of Splines transformed to Lines: ' + str(num_of_splines)

    return path_geo


def dictionaries_definition(text_geo):
    """ define dictionnaries of points, lines, surfaces and volumes """

    # dictionary point:coord(x,y,z)
    dic_point = {}
    for e in text_geo:
        if "Point(" in e:
            dic_point[int(e[e.find('(')+1:e.find(')')])] \
            = tuple(i for i in map(float, e[e.find('{')+1:e.rfind(',')].split(',')))
    # dictionary line:points
    dic_line = {}
    for e in text_geo:
        if "Line(" in e:
            dic_line[int(e[e.find('(')+1:e.find(')')])] \
            = tuple(map(int, e[e.find('{')+1:e.rfind('}')].split(',')))
    # dictionary surface:lines
    dic_surface = {}
    for e in text_geo:
        if "Line Loop(" in e:
            dic_surface[int(e[e.find('(')+1:e.find(')')])] \
            = tuple(map(abs, map(int, e[e.find('{')+1:e.rfind('}')].split(','))))
    # dictionary volume:surfaces
    dic_volume = {}
    for e in text_geo:
        if "Surface Loop(" in e:
            dic_volume[int(e[e.find('(')+1:e.find(')')])] \
            = tuple(map(abs, map(int, e[e.find('{')+1:e.rfind('}')].split(','))))
    return dic_point, dic_line, dic_surface, dic_volume


def famille_definition(dic_point, dic_line, dic_surface, dic_volume):
    """ definition of physical surfaces and volumes """

    def boundaries_definition(dic_point):
        """ definition of scene's boundaries"""

        minx = min([item[0] for item in dic_point.values()])
        maxx = max([item[0] for item in dic_point.values()])
        miny = min([item[1] for item in dic_point.values()])
        maxy = max([item[1] for item in dic_point.values()])
        minz = min([item[2] for item in dic_point.values()])
        maxz = max([item[2] for item in dic_point.values()])
        bound_x, bound_y, bound_z = (minx, maxx), (miny, maxy), (minz, maxz)
        return bound_x, bound_y, bound_z


    def charac_surface(lines, dic_point, dic_line):
        """ for surface composed of lines return coord xyz and normal vector"""

        # list of surface points, removes duplicates
        pt_surf = [p for l in lines for p in dic_line[l]]
        pt_surf = list(set(pt_surf))

        # lists of coordinates x,y,z of each points of the surface
        x = [dic_point[p][0] for p in pt_surf]
        y = [dic_point[p][1] for p in pt_surf]
        z = [dic_point[p][2] for p in pt_surf]

        # in order to determine surface's normal vector, we take 3 points none colinear
        colinear = 1
        while colinear:
            # take 3 points of the surface randomly
            sample = random.sample(pt_surf, 3)
            p1, p2, p3 = dic_point[sample[0]], dic_point[sample[1]], dic_point[sample[2]]
            # their vectors
            v12 = (p2[0]-p1[0],p2[1]-p1[1],p2[2]-p1[2])
            v23 = (p3[0]-p2[0],p3[1]-p2[1],p3[2]-p2[2])
            # test if they are colinear
            Vn = np.cross(v12,v23)
            if not (round(Vn[0], 7) == 0 and round(Vn[1], 7) == 0 and round(Vn[2], 7) == 0):
                colinear = 0
        norm_vect = Vn / sqrt(Vn[0]**2 +Vn[1]**2 +Vn[2]**2)

        return pt_surf, (x,y,z), norm_vect

    ### initialization of physical surfaces and volumes
    VeinTop, VeinLat, VeinLow = [],[],[]
    Building, Roof, Ground = [],[],[]
    Air, TreeV, TreeS = 0,[],[]

    # define boundaries of the scene
    bound_x, bound_y, bound_z = boundaries_definition(dic_point)

    ### definition of physical volumes
    m = max([len(s) for s in dic_volume.values()])
    Air = [v for v, s in dic_volume.items() if len(s) == m][0]
    TreeV = [v for v in dic_volume.keys() if v != Air]
    TreeS = list(set([s for t in TreeV for s in dic_volume[t]]))

    ### definition of physical surfaces

    #----------VeinTop and corners_top
    higherSf, higherVal = 0, 0
    for sf, lines in dic_surface.items():
        x,y,z = charac_surface(lines, dic_point, dic_line)[1]
        # VeinTop : surface with the higher coord z average 
        if sum(z)/len(z) > higherVal:
            higherVal = sum(z)/len(z)
            higherSf = sf
    VeinTop.append(higherSf)
    # corners_top : points composing VeinTop
    corners_top = list(set([pt for li in dic_surface[higherSf] for pt in dic_line[li]]))

    #----------VeinLat and corners_low
    for sf, lines in dic_surface.items():
        pt_surf = charac_surface(lines, dic_point, dic_line)[0]
        # VeinLat : 2 surface's points coord z in corners_top
        if len([pt for pt in pt_surf if pt in corners_top]) == 2:
            VeinLat.append(sf)
    # corners_low : points composing VeinLat not in corners_top
    corners_low = list(set([pt for sf in VeinLat for li in dic_surface[sf]\
                                for pt in dic_line[li] if pt not in corners_top]))

    #----------VeinLow and its normal vector
    for sf, lines in dic_surface.items():
        pt_surf = charac_surface(lines, dic_point, dic_line)[0]
        # VeinLow : >= 4 surface's points ∈ corners_low
        if len([pt for pt in pt_surf if pt in corners_low]) >= 4:
            VeinLow.append(sf)
            # VeinLow normal vector
            nv_VL = charac_surface(lines, dic_point, dic_line)[2]

    #----------Grounds
    for sf, lines in dic_surface.items():
        x,y,z = charac_surface(lines, dic_point, dic_line)[1]
        nv = charac_surface(lines, dic_point, dic_line)[2]
        colinearity = False
        # test colinearity surface's normal vector with VeinLow normal vector
        if nv[0]*nv_VL[1] - nv[1]*nv_VL[0] == nv[0]*nv_VL[2] - nv[2]*nv_VL[0]\
           == nv[1]*nv_VL[2] - nv[2]*nv_VL[1]:
            colinearity = True
        # pass if already affected
        if sf in TreeS +VeinTop +VeinLat + VeinLow:
            pass
        # if VeinLow is horizontal
        elif round(nv_VL[0],6) == round(nv_VL[1],6) == 0:
            # Ground : surface's points coord z == min all coord z
            if [co for co in z if round(co,6) == round(bound_z[0],6)] == z:
                Ground.append(sf)
        # elif VeinLow is not horizontal
        elif nv_VL[0] != 0 or nv_VL[1] != 0:
            # Ground : surface's normal vector colinear with VeinLow normal vector
            if colinearity:
                Ground.append(sf)

    #----------Building and Roof
    for i, ele in dic_surface.items():
        print "face ", i
        nv = charac_surface(ele, dic_point, dic_line)[2]
        # pass if already affected
        if i in TreeS +VeinTop +VeinLat +VeinLow +Ground:
            pass
        # roof detection
        elif detec_roof.get():
            # Building : surface's normal vector z == 0 (surface vertical)
            if round(nv[2], 6) == 0:
                Building.append(i)
            # Roof : the rest
            else:
                Roof.append(i)
        # no roof detection
        else:
            Building.append(i)

    corners = corners_top +corners_low
    nocorner = [pt for pt in dic_point.keys() if pt not in corners]

    return corners_top, corners_low, nocorner, VeinTop, VeinLat, VeinLow, Building, Roof, Ground, Air, TreeV, TreeS


def modif_geo_entities(text_geo, VeinTop, VeinLat, VeinLow, Building, Roof, Ground, Air, TreeV, TreeS):
    """ add to .geo file surfaces definition """

    # add the information and write the .geo file modified
    text_geo.extend(("Physical Volume('Air') = {"+str(Air)+"};\n",
        "Physical Surface('VeinTop') = {"+str(VeinTop).strip('[]')+"};\n",
        "Physical Surface('VeinLat') = {"+str(VeinLat).strip('[]')+"};\n",
        "Physical Surface('VeinLow') = {"+str(VeinLow).strip('[]')+"};\n",
        "Physical Surface('Building') = {"+str(Building).strip('[]')+"};\n"))
    if Ground != []:
        text_geo.extend(("Physical Surface('Ground') = {"+str(Ground).strip('[]')+"};\n"))
    if Roof != []:
        text_geo.extend(("Physical Surface('Roof') = {"+str(Roof).strip('[]')+"};\n"))
    if TreeV != []:
        text_geo.extend(("Physical Volume('TreeV') = {"+str(TreeV).strip('[]')+"};\n"\
            "Physical Surface('TreeS') = {"+str(TreeS).strip('[]')+"};\n"))
    return text_geo


def modif_geo_meshlenght(text_geo, corners_top, corners_low, nocorner, bord_top_var, bord_low_var, rest_var):
    """ add to .geo file mesh caracteristics """

    text_geo.extend(("Characteristic Length {"+str(corners_top).strip('[]')+"} = "+bord_top_var.get()+";\n",
        "Characteristic Length {"+str(corners_low).strip('[]')+"} = "+bord_low_var.get()+";\n",
        "Characteristic Length {"+str(nocorner).strip('[]')+"} = "+rest_var.get()+";\n"))
    return text_geo


def mesh_and_med(path_geo):
    """ open GMSH with .geo modified, mesh it 3DNetgen, save it on .med """

    command_mesh = Popen("gmsh "+ path_geo+ " -1 -2 -3 -smooth 5 -optimize_netgen -format med -saveall", stdout=PIPE, shell=True)
    display_shell(command_mesh)
    path_med = path_geo[:path_geo.rfind(".")] + ".med"
    return path_med


def salome(path_med):
    """ export the .med just created to salome then export it """

    #with open('/opt/salome/appli_V7_6_0/bin/salome/killSalome.py', "r") as ofi:
    #    kill_salo = ofi.readlines()
        
    # create the script for salome : import then export the .med file
    with open("script_salome.py", "w") as ofi:
        ofi.write("import salome\nimport killSalome\nsalome.salome_init()\ntheStudy = salome.myStudy\
                  \nimport SMESH\nfrom salome.smesh import smeshBuilder\
                  \nsmesh = smeshBuilder.New(theStudy)\
                  \n([test], status) = smesh.CreateMeshesFromMED(r'"+path_med+"')\
                  \ntest.ExportMED( r'"+path_med+"', 0, SMESH.MED_V2_2, 1, None ,1)\
                  \nkillSalome.killAllPorts()")                                                                                                                                                              
    # use the script
    command_salome = Popen("/opt/salome/"+salome_folder+"/runAppli "+os.getcwd()+\
                       "/script_salome.py -t", stdout=PIPE, shell=True)
    display_shell(command_salome)
    # delete the script
    os.remove("script_salome.py")


def display_shell(command):
    """ display in the GUI the lines of the command send """

    texte = ' '
    while texte != '':
        texte = command.stdout.readline()
        Afficheopt.insert(END, texte)
        Afficheopt.yview(END)
        Afficheopt.update()


def builder_window(parent):
    """ build the GUI window """

    global path_file_sv, geoormed, bord_top_var, bord_low_var, rest_var, \
           detec_roof, salome_proc, Afficheopt

    path_file_sv = StringVar()
    geoormed = StringVar()
    bord_top_var = StringVar()
    bord_low_var = StringVar()
    rest_var = StringVar()
    detec_roof = BooleanVar()
    salome_proc = BooleanVar()

    Label(parent, text ="Quick-GMSH", font ="Helvetica 12").pack(side =TOP, pady =5)

    def callback(*args):
        """ control activation of widgets for input .brep """

        if path_file_sv.get()[-5:] == ".brep":
            frameO.config(fg ='black')
            for widget in frame3.winfo_children() +[appl_butt, crea_labe, rbutt_geo, rbutt_med]:
                widget.config(state =NORMAL)

        elif path_file_sv.get()[-4:] == ".geo":
            frameO.config(fg ='grey64')
            geoormed.set("med")
            for widget in frame3.winfo_children() +[rbutt_geo]:
                widget.config(state =DISABLED)
            appl_butt.config(state =NORMAL)
            rbutt_med.config(state =NORMAL)

        else:
            for widget in frame3.winfo_children() +[appl_butt, crea_labe, crea_labe, rbutt_geo, rbutt_med]:
                widget.config(state =DISABLED)
                frameO.config(fg ='grey64')

        callback2()
         
    def callback2(*args):
        """ control activation of widgets for output .med """
        try:
            rbutt_med.cget("state")
        except:
            return

        if geoormed.get() == "med" and \
           (rbutt_med.cget("state") == "active" or rbutt_med.cget("state") == "normal"):
            for widget in frame4.winfo_children():
                widget.config(state =NORMAL)

        else:
            for widget in frame4.winfo_children():
                widget.config(state =DISABLED)


    ### entry box and browse button
    frame1 = Frame(parent)
    frame1.pack(side =TOP, ipadx =6)
    path_file_sv.trace("w", callback)
    Label(frame1, text ="Select a .brep or .geo file :").pack(side =TOP, anchor=W)
    Entry(frame1, textvariable =path_file_sv, width =28).pack(side =LEFT)
    Button(frame1, text ="Browse",command =choose_file, width =7).pack()


    ### radio buttons geo and med, and apply button 
    frame2 = Frame(parent)
    frame2.pack(side =TOP, pady =4, ipadx =15)
    geoormed.trace("w", callback2)
    geoormed.set("med")
    appl_butt = Button(frame2, text ="Apply",command =main, width =7, state =DISABLED)
    appl_butt.pack(side =RIGHT, padx =5)
    crea_labe = Label(frame2, text = "To create :", state =DISABLED)
    crea_labe.pack(side =LEFT)
    rbutt_geo = Radiobutton(frame2, text=".geo", variable=geoormed, value="geo", state =DISABLED)
    rbutt_geo.pack()
    rbutt_med = Radiobutton(frame2, text=".med", variable=geoormed, value="med", state =DISABLED)
    rbutt_med.pack()


    ### options 
    frameO = LabelFrame(parent, text =" Options", relief =SUNKEN, bd =2, fg ='grey64')
    frameO.pack(side =TOP, pady =4, padx =4, ipadx =6)

    # for input .brep file frame
    frame3 = Frame(frameO)
    frame3.pack(fill=X)
    Label(frame3, text =" If input is .brep :", state =DISABLED).grid(row =0, column =0, sticky=W)

    # mesh lengh of borders of the scene
    Label(frame3, text ="\tMesh lengh top borders", state =DISABLED).grid(row =1, column =0, sticky=W)
    bord_top_var.set(ml_top_borders)
    Entry(frame3, textvariable =bord_top_var, width =5, state =DISABLED).grid(row =1, column =1)

    Label(frame3, text ="\tMesh lengh low borders", state =DISABLED).grid(row =2, column =0, sticky=W)
    bord_low_var.set(ml_low_borders)
    Entry(frame3, textvariable =bord_low_var, width =5, state =DISABLED).grid(row =2, column =1)

    # mesh lengh of the rest of the scene
    Label(frame3, text ="\tMesh lengh of the rest", state =DISABLED).grid(row =3, column =0, sticky=W)
    rest_var.set(ml_rest)
    Entry(frame3, textvariable =rest_var, width =5, state =DISABLED).grid(row =3, column =1)

    # detection or not of building roofs
    Label(frame3, text ="\tDetection of roofs", width =25, anchor =W, state =DISABLED).grid(row =4, column =0, sticky=W)
    detec_roof.set(roof_detec)
    Radiobutton(frame3, text="yes", variable=detec_roof, value=1, state =DISABLED).grid(row =4, column =1)
    Radiobutton(frame3, text="no", variable=detec_roof, value=0, state =DISABLED).grid(row =4, column =2)

    # for output .med file frame
    frame4 = Frame(frameO)
    frame4.pack(fill=X)
    Label(frame4, text =" If output is .med :", state =DISABLED).grid(row =0, column =0, sticky=W)

    # detection or not of building roofs
    Label(frame4, text ="\tSalome processing", width =25, anchor =W, state =DISABLED).grid(row =1, column =0, sticky=W)
    salome_proc.set(salome_proces)
    Radiobutton(frame4, text="yes", variable=salome_proc, value=1, state =DISABLED).grid(row =1, column =1)
    Radiobutton(frame4, text="no", variable=salome_proc, value=0, state =DISABLED).grid(row =1, column =2)


    ### display area from the shell
    Afficheopt = Text(parent, fg ='white', bg ='black', width =50)
    Afficheopt.pack(side =LEFT, fill =BOTH, pady =6, expand =True)
    scroll = Scrollbar(parent)
    scroll.pack(side =RIGHT, fill =Y, pady =6)
    scroll.config(command =Afficheopt.yview)
    Afficheopt.config(yscrollcommand=scroll.set)


from Tkinter import *
from subprocess import Popen, PIPE
from tkFileDialog import askopenfilename
from tkMessageBox import *
import os, random
import numpy as np
from math import sqrt


if __name__ == '__main__':

    root = Tk()
    root.title("Quick-GMSH")
    root.resizable(width =False, height =False)
    builder_window(root)
    root.mainloop()
