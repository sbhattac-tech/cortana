import os
import numpy as np 
#import wx

def repetation_check(directory_geo):
	f = open(directory_geo)
	physical_surfaces = []
	for x in f:
		if "Physical Surface" in x:
			physical_surfaces.append(x.strip('\n'))
	f.close()

	famille = []
	surfaces = []
	for n in range (0,len(physical_surfaces)):
		surfaces.append([physical_surfaces[n].split("'")[1],physical_surfaces[n].split("{")[1].replace("};","").replace(" ","").split(",")])

	all_surfaces = []
	for x in range (0,len(surfaces)):
		for y in range (0,len(surfaces[x][1])):
			all_surfaces.append(surfaces[x][1][y])

	repetation_surfaces = []
	for g in range (0,len(all_surfaces)):
		check_rep = []
		for h in range (0,len(all_surfaces)):
			if all_surfaces[g] == all_surfaces[h]:
				check_rep.append(all_surfaces[g])
		if len(check_rep) > 1:
			repetation_surfaces.append(check_rep[0])
	print("Repetation Surfaces:")
	print(set(repetation_surfaces))


def match_geo_famille(directory_geo, directory_famille):
	f = open(directory_geo)
	physical_surfaces = []
	for x in f:
		if "Physical Surface" in x:
			physical_surfaces.append(x.strip('\n').split("'")[1])
			#print(x.strip('\n').split("'")[1])
	f.close()

	g = open(directory_famille)
	famille_names = []
	for x in g:
		if "<name>" in x:
			famille_names.append(x.strip('\n').replace("    <name>","").replace("</name>",""))
			#print(x.strip('\n').replace("    <name>","").replace("</name>",""))
	g.close()

	#if famille_names[4][:9] != physical_surfaces[4][:9]:
		#print(famille_names[4][:9])
		#print(physical_surfaces[4][:9])
		#print("Fucking Match")
	if set(physical_surfaces).issubset(set(famille_names)) == True:
		print("Match OK")
	else:
		for m in range (0, len(set(famille_names))):
			if famille_names[m] in physical_surfaces:
				physical_surfaces.remove(famille_names[m])
		print("Surfaces that are not in famille.xml:")
		print(physical_surfaces)

def match_famille_materiau(directory_materiau, directory_famille):
	f = open(directory_materiau)
	materials = []
	for x in f:
		if "<nom>" in x:
			materials.append(x.strip('\n').replace("    <nom>","").replace("</nom>","")[:-1])
	f.close()
	g = open(directory_famille)
	materials_in_famille = []
	for x in g:
		if "<materiau>" in x:
			materials_in_famille.append(x.strip('\n').replace("        <materiau>","").replace("</materiau>",""))
	g.close()
	materials_used = set(materials_in_famille)

	#print(set(materials_used))
	#print(set(materials))

	if set(materials_used).issubset(set(materials)) == True:
		print("Match OK")
	else:
		for m in range (0, len(materials)):
			if materials[m] in set(materials_used):
				materials_used.remove(materials[m])
		print("Materials that are not in materials.xml:")
		print(set(materials_used))

directory_geo = r"/home/solene/Desktop/budejovicka/0_geomed/budejovicka3.geo"
directory_famille = r"/home/solene/Desktop/budejovicka/sim/famille.xml"
directory_materiau = r"/home/solene/Desktop/budejovicka/sim/materiau.xml"

match_famille_materiau(directory_materiau, directory_famille)
match_geo_famille(directory_geo, directory_famille)
repetation_check(directory_geo)


print("Code Complete")

